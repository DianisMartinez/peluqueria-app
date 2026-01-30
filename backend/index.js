import express from "express";
import cors from "cors";
import pkg from "pg";
import dotenv from "dotenv";

dotenv.config();
const { Pool } = pkg;

const app = express();

// ✅ CORS (por si luego conectas Vercel)
app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "DELETE", "PUT", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
  })
);

app.use(express.json());

// ✅ Conexión a Postgres (Neon requiere SSL)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }, // 👈 CLAVE para Neon/Render
});

// ✅ Ruta raíz
app.get("/", (req, res) => {
  res
    .type("text")
    .send(
      "✅ Backend OK. Prueba: /api/health, /api/clients, /api/services?identificador=..."
    );
});

// ✅ Health + prueba DB
app.get("/api/health", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW() as now;");
    res.json({ ok: true, db_time: result.rows[0].now });
  } catch (error) {
    console.error("DB ERROR:", error);
    res.status(500).json({ ok: false, error: "No pude conectar a la DB" });
  }
});

// ✅ Obtener clientas
app.get("/api/clients", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, nombre, rut, telefono, correo, codigo_cliente FROM public.clients ORDER BY id DESC"
    );
    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error obteniendo clientas" });
  }
});

// ✅ Crear clienta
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
    console.error(error);
    res.status(500).json({ error: "Error creando clienta" });
  }
});

// ✅ Servicios por identificador (RUT o SINRUT)
app.get("/api/services", async (req, res) => {
  const { identificador } = req.query;

  if (!identificador) {
    return res.status(400).json({ error: "Falta identificador" });
  }

  try {
    const result = await pool.query(
      `
      SELECT id, identificador, servicio, valor, fecha
      FROM public.services_import
      WHERE identificador = $1
      ORDER BY fecha DESC
      `,
      [String(identificador).trim()]
    );

    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Error buscando servicios" });
  }
});

// ✅ Crear servicio nuevo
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
      RETURNING id, identificador, servicio, valor, fecha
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
    console.error(error);
    res.status(500).json({ error: "Error registrando servicio" });
  }
});

// ✅ Eliminar clienta por id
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

    console.error(error);
    return res.status(500).json({ error: "No se pudo eliminar" });
  }
});

// ✅ Arrancar servidor
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`✅ Backend corriendo en puerto ${PORT}`);
});
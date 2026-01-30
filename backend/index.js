import express from "express";
import cors from "cors";
import pkg from "pg";
import dotenv from "dotenv";

dotenv.config();
const { Pool } = pkg;

const app = express();
app.use(cors());
app.use(express.json());

// conexión a postgres
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// Ruta raíz (para que al abrir localhost:3001 se vea algo)
app.get("/", (req, res) => {
  res
    .type("text")
    .send("✅ Backend OK. Prueba: /api/health, /api/clients, /api/services?identificador=...");
});

// health + prueba DB
app.get("/api/health", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW() as now;");
    res.json({ ok: true, db_time: result.rows[0].now });
  } catch (error) {
    console.error(error);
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
    console.error(error);
    res.status(500).json({ error: "Error obteniendo clientas" });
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
    console.error(error);
    res.status(500).json({ error: "Error creando clienta" });
  }
});

// ✅ obtener servicios por identificador (RUT o SINRUT)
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
    console.error(error);
    res.status(500).json({ error: "Error buscando servicios" });
  }
});

// ✅ crear servicio nuevo (lo guarda en services_import)
app.post("/api/services", async (req, res) => {
  const { identificador, servicio, valor, fecha } = req.body;

  if (!identificador || !servicio || !valor) {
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
    console.error(error);
    res.status(500).json({ error: "Error registrando servicio" });
  }
});

// ✅ al final: arrancar servidor
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`✅ Backend corriendo en http://localhost:${PORT}`);
});
// ✅ eliminar clienta por id (para botón "Eliminar" en /admin)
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
    // 23503 = foreign_key_violation (tiene cosas asociadas)
    if (error?.code === "23503") {
      return res
        .status(409)
        .json({ error: "No se puede eliminar: tiene servicios asociados" });
    }

    console.error(error);
    return res.status(500).json({ error: "No se pudo eliminar" });
  }
});
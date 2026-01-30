import { useEffect, useMemo, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3001";

function pickIdentificador(c) {
  return c?.rut || c?.codigo_cliente || "";
}

export default function Admin() {
  const [clients, setClients] = useState([]);
  const [loadingClients, setLoadingClients] = useState(true);

  const [q, setQ] = useState("");
  const [identificador, setIdentificador] = useState("");
  const [services, setServices] = useState([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [error, setError] = useState("");

  // 🔹 cargar clientas
  useEffect(() => {
    loadClients();
  }, []);

  async function loadClients() {
    try {
      const res = await fetch(`${API_URL}/api/clients`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error cargando clientas");
      setClients(data);
    } catch (e) {
      setError("No pude cargar clientas");
    } finally {
      setLoadingClients(false);
    }
  }

  // 🔹 filtro por nombre o rut
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return clients;

    return clients.filter((c) =>
      [c.nombre, c.rut]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }, [clients, q]);

  // 🔹 buscar historial
  async function buscarServicios(id) {
    const idFinal = (id ?? identificador).trim();
    if (!idFinal) return setError("Falta RUT o SINRUT");

    setError("");
    setLoadingServices(true);
    setServices([]);

    try {
      const res = await fetch(
        `${API_URL}/api/services?identificador=${encodeURIComponent(idFinal)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error");
      setServices(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingServices(false);
    }
  }

  function verHistorial(c) {
    const id = pickIdentificador(c);
    if (!id) return setError("Esta clienta no tiene RUT ni SINRUT");
    setIdentificador(id);
    buscarServicios(id);
    document.getElementById("historial")?.scrollIntoView({ behavior: "smooth" });
  }

  // 🔥 ELIMINAR CLIENTA
  async function eliminarClienta(c) {
    if (!window.confirm(`¿Eliminar a ${c.nombre}?`)) return;

    try {
      const res = await fetch(`${API_URL}/api/clients/${c.id}`, {
        method: "DELETE",
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        // muestra el mensaje real del backend
        throw new Error(data?.error || "No se pudo eliminar");
      }

      // refrescar lista (por si cambió el orden o hay más cambios)
      await loadClients();

      // si estabas viendo historial de esta clienta, limpia
      if (pickIdentificador(c) === identificador) {
        setIdentificador("");
        setServices([]);
      }
    } catch (e) {
      alert(e.message);
    }
  }

  return (
    <div className="app">
      <div className="container">
        <h1>💇‍♀️ Panel Admin</h1>
        <p className="subtle">Buscar clientas por nombre o RUT</p>

        {error && <div className="notice danger">❌ {error}</div>}

        {/* CLIENTAS */}
        <div className="panel">
          <h2>👩‍🦰 Clientas</h2>

          <div className="row">
            <input
              className="input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nombre o RUT"
            />
            <button className="btn" onClick={() => setQ("")}>
              Limpiar
            </button>
          </div>

          {loadingClients ? (
            <p>Cargando…</p>
          ) : (
            <div className="grid">
              {filtered.map((c) => (
                <div key={c.id} className="card">
                  <b>{c.nombre}</b>

                  <p>RUT: {c.rut || "No informado"}</p>
                  <p>Tel: {c.telefono || "—"}</p>
                  <p>Email: {c.correo || "—"}</p>

                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <button
                      className="btn btnPrimary"
                      onClick={() => verHistorial(c)}
                    >
                      Ver historial
                    </button>

                    <button
                      className="btn btnDanger"
                      onClick={() => eliminarClienta(c)}
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* HISTORIAL */}
        <div className="panel" id="historial" style={{ marginTop: 20 }}>
          <h2>🧾 Historial</h2>

          <div className="row">
            <input
              className="input"
              value={identificador}
              onChange={(e) => setIdentificador(e.target.value)}
              placeholder="RUT o SINRUT-0001"
            />
            <button className="btn btnPrimary" onClick={() => buscarServicios()}>
              Buscar
            </button>
          </div>

          {loadingServices ? (
            <p>Buscando…</p>
          ) : services.length === 0 ? (
            <p>No hay servicios.</p>
          ) : (
            services.map((s) => (
              <div key={s.id} className="serviceItem">
                <b>{s.servicio}</b>
                <p>Valor: ${s.valor}</p>
                <p>Fecha: {String(s.fecha).slice(0, 10)}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
import { useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3001";

export default function Registro() {
  const [nombre, setNombre] = useState("");
  const [rut, setRut] = useState("");
  const [telefono, setTelefono] = useState("");
  const [correo, setCorreo] = useState("");
  const [ok, setOk] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();

    if (!nombre.trim()) {
      setError("El nombre es obligatorio");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch(`${API_URL}/api/clients`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre: nombre.trim(),
          rut: rut.trim() || null,
          telefono: telefono.trim() || null,
          correo: correo.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error al registrar");

      setOk(true);
      setNombre("");
      setRut("");
      setTelefono("");
      setCorreo("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <div className="container narrow">
        <h1>💇‍♀️ Registro de Clienta</h1>
        <p className="subtle">Completa tus datos para tu próxima atención ✨</p>

        {ok && (
          <div className="notice ok">✅ ¡Registro exitoso! Gracias por registrarte 💖</div>
        )}

        {error && <div className="notice danger">❌ {error}</div>}

        <form className="form" onSubmit={handleSubmit}>
          <label className="label">Nombre *</label>
          <input
            className="input"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Tu nombre completo"
          />

          <label className="label">RUT (opcional)</label>
          <input
            className="input"
            value={rut}
            onChange={(e) => setRut(e.target.value)}
            placeholder="12.345.678-9"
          />

          <label className="label">Teléfono</label>
          <input
            className="input"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            placeholder="+56 9 ..."
          />

          <label className="label">Correo</label>
          <input
            className="input"
            type="email"
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            placeholder="correo@email.com"
          />

          <button className="btn btnPrimary" disabled={loading}>
            {loading ? "Registrando..." : "Registrarme"}
          </button>
        </form>

        <p className="tiny">Tus datos solo serán usados para tu atención en el salón.</p>
      </div>
    </div>
  );
}
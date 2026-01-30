import { Routes, Route } from "react-router-dom";
import Admin from "./Admin";
import Registro from "./Registro";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Registro />} />
      <Route path="/admin" element={<Admin />} />
    </Routes>
  );
}
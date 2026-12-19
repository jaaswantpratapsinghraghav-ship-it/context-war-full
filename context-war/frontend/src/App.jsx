import { Route, Routes, Link } from "react-router-dom";
import Layout from "./components/Layout.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import NewVerification from "./pages/NewVerification.jsx";
import Analysis from "./pages/Analysis.jsx";
import Results from "./pages/Results.jsx";
import { Empty, buttonClass } from "./components/ui.jsx";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="new" element={<NewVerification />} />
        <Route path="sessions/:id/analysis" element={<Analysis />} />
        <Route path="sessions/:id/results" element={<Results />} />
        <Route path="*" element={<Empty title="Page not found" action={<Link className={buttonClass("primary")} to="/">Go to dashboard</Link>}>That address doesn’t match anything here.</Empty>} />
      </Route>
    </Routes>
  );
}

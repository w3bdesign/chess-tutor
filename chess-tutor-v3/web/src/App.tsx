import { useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import Navbar from "./components/Navbar";
import AnalysisPage from "./pages/AnalysisPage";
import PuzzlesPage from "./pages/PuzzlesPage";
import { connectStateSocket, useGameStore } from "./stores/useGameStore";

function ErrorBanner() {
  const { error, clearError } = useGameStore();
  if (!error) return null;
  return (
    <div
      role="alert"
      className="mb-4 flex items-start justify-between gap-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
    >
      <span>{error}</span>
      <button type="button" onClick={clearError} className="font-medium hover:underline">
        Dismiss
      </button>
    </div>
  );
}

export default function App() {
  useEffect(() => connectStateSocket(), []);
  return (
    <BrowserRouter>
      <div className="mx-auto max-w-screen-2xl p-4">
        <Navbar />
        <ErrorBanner />
        <main>
          <Routes>
            <Route path="/" element={<AnalysisPage />} />
            <Route path="/puzzles" element={<PuzzlesPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}

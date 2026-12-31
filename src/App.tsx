import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { HomePage } from "./pages/HomePage";
import { ScreenerPage } from "./pages/ScreenerPage";
import { ScanPage } from "./pages/ScanPage";
import { StockPage } from "./pages/StockPage";
import { SimplePage } from "./pages/SimplePage";
import { MarketProvider } from "./state/market";

function useTheme() {
  const [theme, setTheme] = useState(() => (localStorage.getItem("borsa101-theme") === "light" ? "light" : "dark"));
  useEffect(() => {
    document.documentElement.classList.toggle("light", theme === "light");
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("borsa101-theme", theme);
  }, [theme]);
  return () => setTheme((current) => (current === "light" ? "dark" : "light"));
}

function AppRoutes() {
  const location = useLocation();
  const onTheme = useTheme();
  const home = location.pathname === "/";
  if (home) return <HomePage onTheme={onTheme} />;
  return (
    <AppShell onTheme={onTheme}>
      <Routes>
        <Route path="/tarama" element={<ScreenerPage />} />
        <Route path="/tarama/:scanId" element={<ScanPage />} />
        <Route path="/hisse/:ticker" element={<StockPage />} />
        <Route path="/goreceli-guc" element={<ScanPage forced="goreceli-guc" />} />
        <Route path="/piyasalar" element={<SimplePage kind="markets" />} />
        <Route path="/araclar" element={<SimplePage kind="tools" />} />
        <Route path="/akademi" element={<SimplePage kind="academy" />} />
        <Route path="/hakkimizda" element={<SimplePage kind="about" />} />
        <Route path="/ara" element={<SimplePage kind="search" />} />
        <Route path="/favoriler" element={<SimplePage kind="favorites" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export default function App() {
  return (
    <MarketProvider>
      <Routes>
        <Route path="*" element={<AppRoutes />} />
      </Routes>
    </MarketProvider>
  );
}

import { Link, Route, Routes, useLocation } from "react-router-dom";
import { useEffect } from "react";
import Layout, { RequireAdmin, RequireAuth } from "./components/Layout";
import Home from "./pages/Home";
import Raffles from "./pages/Raffles";
import RaffleDetail from "./pages/RaffleDetail";
import OrderPay from "./pages/OrderPay";
import MyNumbers from "./pages/MyNumbers";
import Winners from "./pages/Winners";
import Receipt from "./pages/Receipt";
import { ForgotPassword, Login, Register, ResetPassword } from "./pages/Auth";
import { ProfileData, ProfileFinance, ProfileHome, ProfileNotifications, ProfileSupport } from "./pages/Profile";
import { Privacy, Terms } from "./pages/Legal";
import AdminLayout from "./pages/admin/AdminLayout";
import Dashboard from "./pages/admin/Dashboard";
import { CampaignEditor, CampaignList, CampaignParticipants } from "./pages/admin/Campaigns";
import { Audit, CustomerDetail, Customers, Draws, Finance, Settings, Support } from "./pages/admin/Operations";
import { Empty } from "./components/ui";

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollTop />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="rifas" element={<Raffles />} />
          <Route path="rifa/:slug" element={<RaffleDetail />} />
          <Route path="ganhadores" element={<Winners />} />
          <Route path="entrar" element={<Login />} />
          <Route path="cadastro" element={<Register />} />
          <Route path="esqueci-senha" element={<ForgotPassword />} />
          <Route path="redefinir-senha" element={<ResetPassword />} />
          <Route path="termos" element={<Terms />} />
          <Route path="privacidade" element={<Privacy />} />

          <Route path="meus-numeros" element={<RequireAuth><MyNumbers /></RequireAuth>} />
          <Route path="pedido/:id" element={<RequireAuth><OrderPay /></RequireAuth>} />
          <Route path="comprovante/:id" element={<RequireAuth><Receipt /></RequireAuth>} />
          <Route path="perfil" element={<RequireAuth><ProfileHome /></RequireAuth>} />
          <Route path="perfil/dados" element={<RequireAuth><ProfileData /></RequireAuth>} />
          <Route path="perfil/financeiro" element={<RequireAuth><ProfileFinance /></RequireAuth>} />
          <Route path="perfil/notificacoes" element={<RequireAuth><ProfileNotifications /></RequireAuth>} />
          <Route path="perfil/atendimento" element={<RequireAuth><ProfileSupport /></RequireAuth>} />

          <Route path="admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
            <Route index element={<Dashboard />} />
            <Route path="campanhas" element={<CampaignList />} />
            <Route path="campanhas/nova" element={<CampaignEditor />} />
            <Route path="campanhas/:id" element={<CampaignEditor />} />
            <Route path="campanhas/:id/participantes" element={<CampaignParticipants />} />
            <Route path="clientes" element={<Customers />} />
            <Route path="clientes/:id" element={<CustomerDetail />} />
            <Route path="financeiro" element={<Finance />} />
            <Route path="sorteios" element={<Draws />} />
            <Route path="atendimento" element={<Support />} />
            <Route path="auditoria" element={<Audit />} />
            <Route path="configuracoes" element={<Settings />} />
          </Route>
          <Route path="*" element={<Empty title="Página não encontrada" action={<Link to="/" className="btn-gold">Voltar ao início</Link>} />} />
        </Route>
      </Routes>
    </>
  );
}

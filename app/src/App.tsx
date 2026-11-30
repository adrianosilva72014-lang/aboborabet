import { Link, Route, Routes, useLocation } from "react-router-dom";
import { lazy, Suspense, useEffect } from "react";
import Layout, { RequireAdmin, RequireAuth } from "./components/Layout";
import Home from "./pages/Home";
import Raffles from "./pages/Raffles";
import RaffleDetail from "./pages/RaffleDetail";
import MyNumbers from "./pages/MyNumbers";
import Winners from "./pages/Winners";
import { ForgotPassword, Login, Register, ResetPassword } from "./pages/Auth";
import { Empty } from "./components/ui";
import { ProfileHome } from "./pages/Profile";
const OrderPay = lazy(() => import("./pages/OrderPay"));
const Receipt = lazy(() => import("./pages/Receipt"));
const ProfileData = lazy(() => import("./pages/Profile").then((m) => ({ default: m.ProfileData })));
const ProfileFinance = lazy(() => import("./pages/Profile").then((m) => ({ default: m.ProfileFinance })));
const ProfileNotifications = lazy(() => import("./pages/Profile").then((m) => ({ default: m.ProfileNotifications })));
const ProfileSupport = lazy(() => import("./pages/Profile").then((m) => ({ default: m.ProfileSupport })));
const Terms = lazy(() => import("./pages/Legal").then((m) => ({ default: m.Terms })));
const Privacy = lazy(() => import("./pages/Legal").then((m) => ({ default: m.Privacy })));
const AdminLayout = lazy(() => import("./pages/admin/AdminLayout"));
const Dashboard = lazy(() => import("./pages/admin/Dashboard"));
const CampaignList = lazy(() => import("./pages/admin/Campaigns").then((m) => ({ default: m.CampaignList })));
const CampaignEditor = lazy(() => import("./pages/admin/Campaigns").then((m) => ({ default: m.CampaignEditor })));
const CampaignParticipants = lazy(() => import("./pages/admin/Campaigns").then((m) => ({ default: m.CampaignParticipants })));
const ops = () => import("./pages/admin/Operations");
const Customers = lazy(() => ops().then((m) => ({ default: m.Customers })));
const CustomerDetail = lazy(() => ops().then((m) => ({ default: m.CustomerDetail })));
const Finance = lazy(() => ops().then((m) => ({ default: m.Finance })));
const Draws = lazy(() => ops().then((m) => ({ default: m.Draws })));
const Support = lazy(() => ops().then((m) => ({ default: m.Support })));
const Audit = lazy(() => ops().then((m) => ({ default: m.Audit })));
const Settings = lazy(() => ops().then((m) => ({ default: m.Settings })));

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

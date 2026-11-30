import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { CONFIG } from "../config";
import { ageFrom, isValidCPF, maskCPF, maskPhone, onlyDigits } from "../lib/format";
import { errorMessage } from "../lib/errors";
import { ErrorBox, Icon } from "../components/ui";

function Shell({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md animate-rise py-4">
      <div className="mb-6 flex justify-center"><img src="/logo-grande.png" alt="Abóbora Rifa" className="h-24 w-auto drop-shadow-[0_0_18px_rgba(255,122,0,.4)]" /></div>
      <h1 className="text-center font-display text-3xl font-semibold">{title}</h1>
      {sub && <p className="mt-1 text-center text-sm text-mute">{sub}</p>}
      <div className="card mt-6 p-5 sm:p-6">{children}</div>
    </div>
  );
}

function PasswordInput({ value, onChange, id, autoComplete }: { value: string; onChange: (v: string) => void; id: string; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} className="input pr-12" autoComplete={autoComplete} required minLength={8} />
      <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center text-mute" aria-label={show ? "Ocultar senha" : "Mostrar senha"}><Icon name="eye" /></button>
    </div>
  );
}

export function Login() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { session } = useAuth();
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const back = sp.get("volta") || "/";
  useEffect(() => { if (session) nav(back, { replace: true }); }, [session]);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw });
    setBusy(false);
    if (error) setErr(errorMessage(error)); else nav(back, { replace: true });
  };
  return (
    <Shell title="Entrar" sub="Acesse seus números e participe das rifas">
      <form onSubmit={submit} className="space-y-4">
        <div><label className="label" htmlFor="email">E-mail</label><input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" autoComplete="email" required /></div>
        <div><label className="label" htmlFor="pw">Senha</label><PasswordInput id="pw" value={pw} onChange={setPw} autoComplete="current-password" /></div>
        {err && <ErrorBox message={err} />}
        <button className="btn-gold w-full" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
        <div className="flex justify-between text-sm"><Link to="/esqueci-senha" className="text-mute underline">Esqueci a senha</Link><Link to={`/cadastro?volta=${encodeURIComponent(back)}`} className="text-gold-light">Criar conta</Link></div>
      </form>
    </Shell>
  );
}

export function Register() {
  const [f, setF] = useState({ full_name: "", cpf: "", phone: "", email: "", birth_date: "", pw: "", pw2: "" });
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => {
    let v = e.target.value;
    if (k === "cpf") v = maskCPF(v);
    if (k === "phone") v = maskPhone(v);
    setF({ ...f, [k]: v });
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    if (f.full_name.trim().split(/\s+/).length < 2) return setErr("Informe nome e sobrenome.");
    if (!isValidCPF(f.cpf)) return setErr("CPF inválido.");
    if (onlyDigits(f.phone).length < 10) return setErr("Telefone inválido.");
    if (!f.birth_date || ageFrom(f.birth_date) < 18) return setErr("É preciso ter 18 anos ou mais para participar.");
    if (f.pw.length < 8 || !/[A-Za-z]/.test(f.pw) || !/\d/.test(f.pw)) return setErr("A senha precisa ter 8 caracteres, com letras e números.");
    if (f.pw !== f.pw2) return setErr("As senhas não conferem.");
    if (!agree) return setErr("Aceite os termos de uso e a política de privacidade.");
    setBusy(true);
    const { error } = await supabase.auth.signUp({
      email: f.email.trim().toLowerCase(), password: f.pw,
      options: {
        emailRedirectTo: `${location.origin}/entrar`,
        data: { full_name: f.full_name.trim(), cpf: onlyDigits(f.cpf), phone: onlyDigits(f.phone), birth_date: f.birth_date, terms_version: CONFIG.termsVersion },
      },
    });
    setBusy(false);
    if (error) setErr(errorMessage(error)); else setDone(true);
  };
  if (done) return (
    <Shell title="Confirme seu e-mail">
      <p className="text-center text-mute">Enviamos um link de verificação para <b className="text-white">{f.email}</b>. Abra o e-mail e toque no link para ativar sua conta.</p>
      <Link to="/entrar" className="btn-gold mt-5 w-full">Ir para o login</Link>
    </Shell>
  );
  return (
    <Shell title="Criar conta" sub="Seus dados são protegidos conforme a LGPD">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div><label className="label" htmlFor="n">Nome completo</label><input id="n" value={f.full_name} onChange={set("full_name")} className="input" autoComplete="name" required /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="c">CPF</label><input id="c" value={f.cpf} onChange={set("cpf")} className="input" inputMode="numeric" required /></div>
          <div><label className="label" htmlFor="b">Nascimento</label><input id="b" type="date" value={f.birth_date} onChange={set("birth_date")} className="input" required /></div>
        </div>
        <div><label className="label" htmlFor="t">Telefone (WhatsApp)</label><input id="t" value={f.phone} onChange={set("phone")} className="input" inputMode="tel" autoComplete="tel" required /></div>
        <div><label className="label" htmlFor="e">E-mail</label><input id="e" type="email" value={f.email} onChange={set("email")} className="input" autoComplete="email" required /></div>
        <div><label className="label" htmlFor="p1">Senha</label><PasswordInput id="p1" value={f.pw} onChange={(v) => setF({ ...f, pw: v })} autoComplete="new-password" /><p className="mt-1 text-xs text-mute">Mínimo 8 caracteres, com letras e números.</p></div>
        <div><label className="label" htmlFor="p2">Confirmar senha</label><PasswordInput id="p2" value={f.pw2} onChange={(v) => setF({ ...f, pw2: v })} autoComplete="new-password" /></div>
        <label className="flex items-start gap-3 text-sm text-mute">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#F7A823]" />
          <span>Tenho 18 anos ou mais e aceito os <Link to="/termos" className="text-gold-light underline">termos de uso</Link> e a <Link to="/privacidade" className="text-gold-light underline">política de privacidade</Link>.</span>
        </label>
        {err && <ErrorBox message={err} />}
        <button className="btn-gold w-full" disabled={busy}>{busy ? "Criando conta…" : "Criar conta"}</button>
        <p className="text-center text-sm text-mute">Já tem conta? <Link to="/entrar" className="text-gold-light">Entrar</Link></p>
      </form>
    </Shell>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/redefinir-senha` });
    setBusy(false);
    if (error) setErr(errorMessage(error)); else setSent(true);
  };
  return (
    <Shell title="Recuperar senha" sub="Enviaremos um link para criar uma nova senha">
      {sent ? <p className="text-center text-mute">Se existir uma conta com <b className="text-white">{email}</b>, você vai receber o link em instantes.</p> : (
        <form onSubmit={submit} className="space-y-4">
          <div><label className="label" htmlFor="fe">E-mail</label><input id="fe" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" required /></div>
          {err && <ErrorBox message={err} />}
          <button className="btn-gold w-full" disabled={busy}>{busy ? "Enviando…" : "Enviar link"}</button>
        </form>
      )}
      <Link to="/entrar" className="mt-4 block text-center text-sm text-mute underline">Voltar ao login</Link>
    </Shell>
  );
}

export function ResetPassword() {
  const nav = useNavigate();
  const { session } = useAuth();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return setErr("A senha precisa ter 8 caracteres, com letras e números.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) setErr(errorMessage(error)); else nav("/perfil", { replace: true });
  };
  return (
    <Shell title="Nova senha">
      {!session ? <ErrorBox message="Link inválido ou expirado. Peça um novo link de recuperação." /> : (
        <form onSubmit={submit} className="space-y-4">
          <div><label className="label" htmlFor="np">Nova senha</label><PasswordInput id="np" value={pw} onChange={setPw} autoComplete="new-password" /></div>
          {err && <ErrorBox message={err} />}
          <button className="btn-gold w-full" disabled={busy}>Salvar nova senha</button>
        </form>
      )}
    </Shell>
  );
}

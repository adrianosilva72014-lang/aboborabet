// Segurança do Ultra Controle: autenticador (Google Authenticator / TOTP) com QR code, usando o MFA nativo do Supabase.
// Expõe window.Seg para index.html e marketing.html.
(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const abrir = (html) => { $("#dlgc").innerHTML = html; if (!$("#dlg").open) $("#dlg").showModal(); };
  const fechar = () => { if ($("#dlg").open) $("#dlg").close(); };

  async function fatorAtivo(sb) {
    const { data, error } = await sb.auth.mfa.listFactors();
    if (error) throw error;
    return (data?.totp ?? []).find((f) => f.status === "verified") ?? null;
  }
  async function nivel(sb) {
    const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    return data ?? { currentLevel: "aal1", nextLevel: "aal1" };
  }
  async function verificar(sb, fatorId, codigo) {
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fatorId, code: String(codigo).replace(/\D/g, "") });
    if (error) throw new Error(/invalid|expired/i.test(error.message) ? "Código incorreto ou expirado. Confira a hora do celular e tente o código novo." : error.message);
  }
  const campoCodigo = (id) => `<input id="${id}" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="000000" required style="font-size:28px;letter-spacing:.4em;text-align:center">`;

  // Depois do login com senha: se a pessoa tem autenticador, exige o código antes de abrir o painel.
  async function garantirLogin(sb, container) {
    const n = await nivel(sb);
    if (n.nextLevel !== "aal2" || n.currentLevel === "aal2") return true;
    const fator = await fatorAtivo(sb);
    if (!fator) return true;
    return await new Promise((ok) => {
      container.innerHTML = `<div class="login"><div class="card"><h2>Código do autenticador</h2><p class="mut">Abra o Google Authenticator e digite o código de 6 dígitos do Ultra Controle.</p>
        <form id="fmfa">${campoCodigo("cmfa")}<div class="linha" style="margin-top:12px"><button>Entrar</button><button type="button" class="sec" id="smfa">Sair</button></div><p class="mut" id="emfa"></p></form></div></div>`;
      $("#cmfa").focus();
      $("#smfa").onclick = async () => { await sb.auth.signOut(); location.reload(); };
      $("#fmfa").onsubmit = async (e) => {
        e.preventDefault();
        try { await verificar(sb, fator.id, $("#cmfa").value); ok(true); }
        catch (err) { $("#emfa").textContent = err.message; $("#cmfa").value = ""; $("#cmfa").focus(); }
      };
    });
  }

  // Pede o código (sobe a sessão para aal2). Retorna true se confirmado.
  async function pedirCodigo(sb, motivo = "Confirme esta ação") {
    if ((await nivel(sb)).currentLevel === "aal2") return true;
    const fator = await fatorAtivo(sb);
    if (!fator) {
      abrir(`<h3>Ative o autenticador primeiro</h3><p>Ações sensíveis exigem o código do Google Authenticator. Ative em <b>Segurança</b> (leva 1 minuto).</p><div class="linha"><button id="iseg">Ir para Segurança</button><button class="sec" id="fx">Agora não</button></div>`);
      $("#fx").onclick = fechar; $("#iseg").onclick = () => { fechar(); location.href = "index.html#seguranca"; };
      return false;
    }
    return await new Promise((ok) => {
      abrir(`<h3>${esc(motivo)}</h3><p class="mut">Digite o código de 6 dígitos do Google Authenticator.</p><form id="fcod">${campoCodigo("ccod")}<div class="linha" style="margin-top:12px"><button>Confirmar</button><button type="button" class="sec" id="fx">Cancelar</button></div><p class="mut" id="ecod" style="color:var(--err)"></p></form>`);
      $("#ccod").focus();
      $("#fx").onclick = () => { fechar(); ok(false); };
      $("#fcod").onsubmit = async (e) => {
        e.preventDefault();
        try { await verificar(sb, fator.id, $("#ccod").value); fechar(); ok(true); }
        catch (err) { $("#ecod").textContent = err.message; $("#ccod").value = ""; }
      };
    });
  }

  // Executa algo sensível; se o servidor/banco recusar por falta do código, pede o código e tenta de novo uma vez.
  // fn deve retornar { negado: true } quando a recusa for por falta de código.
  async function comCodigo(sb, motivo, fn) {
    let r = await fn();
    if (!r?.negado) return r;
    if (!(await pedirCodigo(sb, motivo))) return { cancelado: true };
    r = await fn();
    return r;
  }

  // Tela de Segurança: ativar com QR code, listar e remover.
  async function painelSeguranca(sb, el, aviso) {
    const { data } = await sb.auth.mfa.listFactors();
    const ativos = (data?.totp ?? []).filter((f) => f.status === "verified");
    const n = await nivel(sb);
    el.innerHTML = `<h2>Segurança</h2>
      <div class="card"><h3>Autenticador (Google Authenticator)</h3>
      ${ativos.length ? `<p><span class="tag o">Ativo</span> Seu login e as ações sensíveis pedem o código de 6 dígitos.</p>${ativos.map((f) => `<div class="linha"><span>${esc(f.friendly_name || "Autenticador")}</span><span class="mut">desde ${new Date(f.created_at).toLocaleDateString("pt-BR")}</span><button class="mini sec" data-rem="${esc(f.id)}">Remover</button></div>`).join("")}`
      : `<p>Proteja o painel: com o autenticador ativo, ninguém entra nem aprova ações sensíveis (ligar/desligar robô, aprovar e publicar campanhas, enviar mensagens, mudar equipe e limites) só com a senha.</p><button id="bativar">Ativar com QR code</button>`}
      <p class="mut">Sessão atual: ${n.currentLevel === "aal2" ? "confirmada com código ✓" : "só com senha"}</p></div>
      <div class="card"><h3>Como usar</h3><p class="mut">1. Instale o Google Authenticator (ou Microsoft Authenticator) no celular. 2. Toque em "Ativar com QR code" e escaneie. 3. Digite o código que aparece. Guarde o código de texto exibido junto do QR em local seguro: ele recupera o acesso se você trocar de celular.</p></div>`;
    const b = $("#bativar");
    if (b) b.onclick = async () => {
      b.disabled = true;
      // remove tentativas antigas não concluídas
      for (const f of (data?.all ?? []).filter((x) => x.status !== "verified")) await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data: en, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Ultra Controle " + new Date().toLocaleDateString("pt-BR") });
      if (error) { aviso(error.message, true); b.disabled = false; return; }
      abrir(`<h3>Escaneie no Google Authenticator</h3><img alt="QR code do autenticador" src="${en.totp.qr_code}" style="width:220px;height:220px;background:#fff;border-radius:16px;padding:10px;display:block;margin:0 auto">
        <p class="mut" style="text-align:center">Ou digite a chave: <code>${esc(en.totp.secret)}</code></p>
        <form id="fen">${campoCodigo("cen")}<div class="linha" style="margin-top:12px"><button>Ativar</button><button type="button" class="sec" id="fx">Cancelar</button></div><p class="mut" id="een" style="color:var(--err)"></p></form>`);
      $("#fx").onclick = async () => { fechar(); await sb.auth.mfa.unenroll({ factorId: en.id }); painelSeguranca(sb, el, aviso); };
      $("#fen").onsubmit = async (e) => {
        e.preventDefault();
        try { await verificar(sb, en.id, $("#cen").value); fechar(); aviso("Autenticador ativado ✓"); painelSeguranca(sb, el, aviso); }
        catch (err) { $("#een").textContent = err.message; $("#cen").value = ""; }
      };
    };
    el.querySelectorAll("[data-rem]").forEach((x) => x.onclick = async () => {
      if (!(await pedirCodigo(sb, "Confirme para remover o autenticador"))) return;
      const { error } = await sb.auth.mfa.unenroll({ factorId: x.dataset.rem });
      if (error) aviso(error.message, true); else aviso("Autenticador removido");
      painelSeguranca(sb, el, aviso);
    });
  }

  window.Seg = { garantirLogin, pedirCodigo, comCodigo, painelSeguranca, nivel };
})();

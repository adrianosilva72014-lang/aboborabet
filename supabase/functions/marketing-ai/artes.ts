// Geração determinística de artes (SVG) para Meta, sempre com os avisos obrigatórios.
const x = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function quebrar(texto, maxCar, maxLinhas) {
  const palavras = String(texto ?? "").split(/\s+/).filter(Boolean), linhas = [];
  let l = "";
  for (const p of palavras) {
    if ((l + " " + p).trim().length > maxCar) { if (l) linhas.push(l); l = p; } else l = (l + " " + p).trim();
    if (linhas.length === maxLinhas) break;
  }
  if (l && linhas.length < maxLinhas) linhas.push(l);
  return linhas;
}

export const TAMANHOS = { feed: [1080, 1080], stories: [1080, 1920], reels: [1080, 1920], banner: [1200, 628], display: [300, 250] };
const PALETAS = {
  noite: { f1: "#0b0705", f2: "#2a1204", txt: "#ffffff", sub: "#f3d9b8", ac1: "#ff8a2a", ac2: "#ff5e00", ouro: "#f2c35b" },
  ouro: { f1: "#1a1204", f2: "#3d2a06", txt: "#ffffff", sub: "#fbe7b6", ac1: "#f2c35b", ac2: "#d9961e", ouro: "#ffe08a" },
  claro: { f1: "#ffffff", f2: "#ffe9d6", txt: "#1a0e05", sub: "#5c4330", ac1: "#ff7a1a", ac2: "#ff5e00", ouro: "#c7860b" },
};

export function arteSVG({ formato = "feed", titulo, texto, cta, selo, estilo = "noite", marca = "AboboraBet", avisos = true }) {
  const [W, H] = TAMANHOS[formato] ?? TAMANHOS.feed;
  const p = PALETAS[estilo] ?? PALETAS.noite;
  const k = Math.min(W, H) / 1080, vert = H > W * 1.3, horiz = W > H * 1.5;
  const fT = Math.round((horiz ? 64 : 92) * k), fS = Math.round((horiz ? 30 : 40) * k);
  const lt = quebrar(titulo, horiz ? 26 : 16, 3), ls = quebrar(texto, horiz ? 52 : 30, 3);
  const y0 = vert ? H * 0.40 : horiz ? H * 0.32 : H * 0.36;
  const tit = lt.map((l, i) => `<text x="${W * 0.08}" y="${y0 + i * fT * 1.08}" font-size="${fT}" font-weight="900" fill="${p.txt}">${x(l)}</text>`).join("");
  const ySub = y0 + lt.length * fT * 1.08 + fS * 0.6;
  const sub = ls.map((l, i) => `<text x="${W * 0.08}" y="${ySub + i * fS * 1.3}" font-size="${fS}" fill="${p.sub}">${x(l)}</text>`).join("");
  const bw = Math.min(W * 0.6, (String(cta ?? "Saiba mais").length * fS * 0.62) + fS * 2.4), bh = fS * 2.1, by = Math.min(H - bh - 130 * k, ySub + ls.length * fS * 1.3 + fS * 1.2);
  const ctaSvg = `<g><rect x="${W * 0.08}" y="${by}" width="${bw}" height="${bh}" rx="${bh / 2}" fill="url(#bt)"/><rect x="${W * 0.08}" y="${by}" width="${bw}" height="${bh / 2}" rx="${bh / 4}" fill="#fff" opacity=".18"/><text x="${W * 0.08 + bw / 2}" y="${by + bh * 0.64}" font-size="${fS * 0.95}" font-weight="800" fill="#fff" text-anchor="middle">${x(cta ?? "Saiba mais")}</text></g>`;
  const seloSvg = selo ? `<g transform="translate(${W * 0.08} ${y0 - fT * 1.6})"><rect width="${(String(selo).length * fS * 0.55) + fS * 1.6}" height="${fS * 1.5}" rx="${fS * 0.75}" fill="${p.ouro}" opacity=".2" stroke="${p.ouro}"/><text x="${fS * 0.8}" y="${fS * 1.03}" font-size="${fS * 0.8}" font-weight="700" fill="${p.ouro}">${x(selo)}</text></g>` : "";
  const fR = Math.max(14, Math.round(24 * k));
  const rodape = avisos ? `<rect x="0" y="${H - 86 * k}" width="${W}" height="${86 * k}" fill="#000" opacity=".45"/><g font-size="${fR}" fill="#fff"><rect x="${W * 0.08}" y="${H - 66 * k}" width="${62 * k}" height="${44 * k}" rx="${10 * k}" fill="none" stroke="#fff" stroke-width="${3 * k}"/><text x="${W * 0.08 + 31 * k}" y="${H - 36 * k}" text-anchor="middle" font-weight="900">18+</text><text x="${W * 0.08 + 80 * k}" y="${H - 36 * k}">Jogue com responsabilidade · Proibido para menores de 18 anos</text></g>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Baloo 2, Arial Black, Arial, sans-serif">
<defs><linearGradient id="fd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.f1}"/><stop offset="1" stop-color="${p.f2}"/></linearGradient>
<radialGradient id="br" cx=".85" cy=".15" r=".7"><stop offset="0" stop-color="${p.ac1}" stop-opacity=".55"/><stop offset="1" stop-color="${p.ac1}" stop-opacity="0"/></radialGradient>
<linearGradient id="bt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.ac1}"/><stop offset="1" stop-color="${p.ac2}"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#fd)"/><rect width="${W}" height="${H}" fill="url(#br)"/>
<circle cx="${W * 0.86}" cy="${H * (vert ? 0.17 : 0.2)}" r="${150 * k}" fill="${p.ac1}" opacity=".9"/><circle cx="${W * 0.86}" cy="${H * (vert ? 0.17 : 0.2)}" r="${150 * k}" fill="none" stroke="${p.ouro}" stroke-width="${6 * k}" opacity=".6"/>
<path d="M${W * 0.86 - 40 * k} ${H * (vert ? 0.17 : 0.2) - 140 * k} q${30 * k} ${-50 * k} ${70 * k} ${-30 * k}" stroke="#3b5d1e" stroke-width="${18 * k}" fill="none" stroke-linecap="round"/>
<text x="${W * 0.08}" y="${(horiz ? 70 : 110) * k}" font-size="${(horiz ? 38 : 52) * k}" font-weight="900" fill="${p.ouro}">${x(marca)}</text>
${seloSvg}${tit}${sub}${ctaSvg}${rodape}</svg>`;
}

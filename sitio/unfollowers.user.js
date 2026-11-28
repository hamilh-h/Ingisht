// ==UserScript==
// @name         Unfollowers Panel
// @namespace    unfollowers-panel
// @version      1.0.0
// @description  Añade un botón en instagram.com que abre un panel para ver quién no te sigue de vuelta.
// @match        https://www.instagram.com/*
// @grant        none
// @inject-into  page
// @run-at       document-idle
// ==/UserScript==

// Panel Unfollowers: se inyecta en www.instagram.com (marcador o extensión).
// Define window.__iuAbrir(); llamarla abre el panel.
window.__iuAbrir = window.__iuAbrir || (function () {
  let host = null;

  return function abrir() {
    if (location.hostname !== "www.instagram.com") {
      alert("Abre https://www.instagram.com con tu sesión iniciada y vuelve a pulsar el marcador.");
      return;
    }
    if (host) { host.style.display = ""; return; }
    host = document.createElement("div");
    document.body.appendChild(host);
    iniciar(host, () => { host = null; });
  };

  async function iniciar(host, alCerrar) {
    const CONFIG = {
      porPagina: 50,
      pausaEntrePaginas: 1000,
      paginasAntesDePausaLarga: 15,
      pausaLarga: 10000,
      pausaEntreUnfollows: 4000,
      pausaCada5Unfollows: 300000,
    };
    const APP_ID = "936619743392459";
    const CLAVE_WL = "iu_whitelist_simple";

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const conVariacion = (ms) => ms + Math.floor(Math.random() * ms * 0.3);
    const getCookie = (n) =>
      document.cookie.split("; ").find((c) => c.startsWith(n + "="))?.split("=")[1] ?? null;

    // ---------- Interfaz (Shadow DOM para no chocar con el CSS de la web) ----------
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      .p{position:fixed;top:16px;right:16px;z-index:2147483647;width:360px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);display:flex;flex-direction:column;background:#16181d;color:#eef0f3;font:13px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;border:1px solid #2c3038;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.45);overflow:hidden}
      header{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid #2c3038;font-weight:600;font-size:14px}
      button{font:inherit;cursor:pointer;border:1px solid #2c3038;background:#22262e;color:inherit;border-radius:6px;padding:6px 10px}
      button:hover:not(:disabled){background:#2b3039}
      button:disabled{opacity:.45;cursor:not-allowed}
      button:focus-visible,input:focus-visible,a:focus-visible{outline:2px solid #4f9cf7;outline-offset:1px}
      .danger{background:#d9483b;border-color:#d9483b;color:#fff}
      .danger:hover:not(:disabled){background:#c23b2f}
      .bar{height:3px;background:#2c3038}.bar i{display:block;height:100%;width:0;background:#4f9cf7;transition:width .3s}
      .st{padding:8px 12px;color:#a4abb8;min-height:1.4em}
      ul{list-style:none;margin:0;padding:0;overflow:auto;flex:1;border-top:1px solid #2c3038}
      li{display:flex;align-items:center;gap:8px;padding:6px 12px;border-bottom:1px solid #20242b}
      li.wl{opacity:.5}
      li.vacio{color:#a4abb8;justify-content:center;padding:16px}
      .grow{flex:1;min-width:0}
      .grow a{color:inherit;text-decoration:none;font-weight:600;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .grow a:hover{text-decoration:underline}
      .grow small{display:block;color:#a4abb8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .star{border:none;background:none;font-size:16px;padding:2px 4px;color:#5d6471}.star.on{color:#f2c14e}
      footer{display:flex;gap:6px;flex-wrap:wrap;padding:10px 12px;border-top:1px solid #2c3038}
      footer .danger{margin-left:auto}
      .nota{padding:0 12px 10px;color:#7d8594;font-size:11px}
      @media (max-width:520px){
        .p{top:auto;bottom:0;left:0;right:0;width:auto;max-width:none;max-height:78vh;border-radius:14px 14px 0 0;padding-bottom:env(safe-area-inset-bottom,0px);font-size:14px}
        li{padding:10px 12px}
        input[type=checkbox]{width:20px;height:20px}
        button{padding:9px 12px}
        .star{font-size:20px}
      }
    </style>
    <div class="p" role="dialog" aria-label="Panel Unfollowers">
      <header><span>Unfollowers</span><button id="x" title="Cerrar">✕</button></header>
      <div class="bar"><i id="bar"></i></div>
      <div class="st" id="st" role="status">Preparando…</div>
      <ul id="list"></ul>
      <footer>
        <button id="all" disabled>Seleccionar todos</button>
        <button id="copy" disabled>Copiar lista</button>
        <button id="go" class="danger" disabled>Dejar de seguir (0)</button>
      </footer>
      <div class="nota">★ protege una cuenta para que nunca se deje de seguir.</div>
    </div>`;

    const $ = (id) => root.getElementById(id);
    const ui = { st: $("st"), bar: $("bar"), list: $("list"), all: $("all"), copy: $("copy"), go: $("go") };
    const estado = (t) => { ui.st.textContent = t; };
    const progreso = (p) => { ui.bar.style.width = p + "%"; };

    let modo = "escaneando"; // escaneando | listo | dejando | error
    let lista = [];
    const sel = new Set();
    let detener = false;

    $("x").onclick = () => {
      if (modo === "listo" || modo === "error") { host.remove(); alCerrar(); }
      else host.style.display = "none"; // sigue trabajando en segundo plano
    };

    let wl;
    try { wl = new Set(JSON.parse(localStorage.getItem(CLAVE_WL) || "[]")); } catch { wl = new Set(); }
    const guardarWl = () => { try { localStorage.setItem(CLAVE_WL, JSON.stringify([...wl])); } catch {} };

    function render() {
      ui.list.textContent = "";
      if (modo !== "escaneando" && lista.length === 0) {
        const li = document.createElement("li");
        li.className = "vacio";
        li.textContent = "Todas las cuentas que sigues te siguen de vuelta.";
        ui.list.append(li);
      }
      for (const u of lista) {
        const enWl = wl.has(u.usuario);
        const li = document.createElement("li");
        if (enWl) li.className = "wl";

        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = sel.has(u.id);
        cb.disabled = enWl || modo !== "listo";
        cb.setAttribute("aria-label", "Seleccionar " + u.usuario);
        cb.onchange = () => { cb.checked ? sel.add(u.id) : sel.delete(u.id); actualizar(); };

        const info = document.createElement("div");
        info.className = "grow";
        const a = document.createElement("a");
        a.href = "/" + u.usuario + "/";
        a.target = "_blank";
        a.rel = "noreferrer";
        a.textContent = u.usuario + (u.verificado ? " ✔" : "");
        const sm = document.createElement("small");
        sm.textContent = [u.nombre, u.privado ? "privada" : ""].filter(Boolean).join(" · ") || " ";
        info.append(a, sm);

        const star = document.createElement("button");
        star.className = "star" + (enWl ? " on" : "");
        star.textContent = "★";
        star.title = enWl ? "Quitar protección" : "Proteger (no dejar de seguir)";
        star.onclick = () => {
          if (enWl) wl.delete(u.usuario);
          else { wl.add(u.usuario); sel.delete(u.id); }
          guardarWl();
          render();
        };

        li.append(cb, info, star);
        ui.list.append(li);
      }
      actualizar();
    }

    function actualizar() {
      const listo = modo === "listo";
      ui.all.disabled = !listo || lista.length === 0;
      ui.copy.disabled = lista.length === 0;
      if (modo === "dejando") {
        ui.go.textContent = "Detener";
        ui.go.disabled = detener;
      } else {
        ui.go.textContent = `Dejar de seguir (${sel.size})`;
        ui.go.disabled = !listo || sel.size === 0;
      }
    }

    ui.all.onclick = () => {
      const elegibles = lista.filter((u) => !wl.has(u.usuario));
      const todos = elegibles.length > 0 && elegibles.every((u) => sel.has(u.id));
      sel.clear();
      if (!todos) elegibles.forEach((u) => sel.add(u.id));
      render();
    };

    ui.copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(lista.map((u) => u.usuario).join("\n"));
        estado(`Lista copiada (${lista.length} usuarios).`);
      } catch {
        estado("No se pudo copiar al portapapeles.");
      }
    };

    // ---------- Peticiones ----------
    const cabeceras = () => ({
      "X-IG-App-ID": APP_ID,
      "X-CSRFToken": getCookie("csrftoken") || "",
      "X-Requested-With": "XMLHttpRequest",
    });

    async function esperar(ms, texto) {
      const fin = Date.now() + ms;
      while (Date.now() < fin && !detener) {
        if (texto) estado(`${texto} ${Math.ceil((fin - Date.now()) / 1000)} s`);
        await sleep(Math.min(1000, fin - Date.now()));
      }
    }

    async function pedirJSON(url, reintentos = 3) {
      for (let intento = 0; ; intento++) {
        try {
          const res = await fetch(url, { credentials: "include", headers: cabeceras() });
          if (res.status === 429) throw Object.assign(new Error("demasiadas peticiones"), { limite: true });
          if (!res.ok) throw new Error("HTTP " + res.status);
          const data = await res.json();
          if (data.status === "fail") throw Object.assign(new Error(data.message || "fallo"), { limite: true });
          return data;
        } catch (e) {
          if (intento >= reintentos) throw e;
          await esperar((e.limite ? 30 : 5) * (intento + 1) * 1000, `Instagram pide calma. Reintentando en`);
        }
      }
    }

    async function obtenerLista(tipo, alAvanzar) {
      const miId = getCookie("ds_user_id");
      const usuarios = [];
      let maxId = null, paginas = 0;
      while (true) {
        let url = `https://www.instagram.com/api/v1/friendships/${miId}/${tipo}/?count=${CONFIG.porPagina}&search_surface=follow_list_page`;
        if (maxId) url += `&max_id=${encodeURIComponent(maxId)}`;
        const data = await pedirJSON(url);
        const lote = data.users || [];
        usuarios.push(...lote);
        alAvanzar(usuarios.length);
        if (!data.next_max_id || data.next_max_id === maxId || lote.length === 0) break;
        maxId = data.next_max_id;
        paginas++;
        if (paginas % CONFIG.paginasAntesDePausaLarga === 0) await esperar(CONFIG.pausaLarga, "Pausa de seguridad…");
        else await sleep(conVariacion(CONFIG.pausaEntrePaginas));
      }
      return usuarios;
    }

    async function unfollow(id) {
      const body = new URLSearchParams({ user_id: id, container_module: "profile" });
      try {
        const token = window.require?.("DTSGInitialData")?.token;
        if (token) body.set("fb_dtsg", token);
      } catch {}
      const res = await fetch(`https://www.instagram.com/api/v1/friendships/destroy/${id}/`, {
        method: "POST",
        credentials: "include",
        headers: { ...cabeceras(), "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      });
      const texto = await res.text();
      if (res.status === 429 || /feedback_required|checkpoint|action_blocked|try again later/i.test(texto)) return "bloqueado";
      try {
        const data = JSON.parse(texto);
        return data.status === "ok" && data.friendship_status?.following !== true ? "ok" : "fallo";
      } catch {
        return "fallo";
      }
    }

    // ---------- Escaneo ----------
    if (!getCookie("ds_user_id")) {
      modo = "error";
      estado("No hay sesión iniciada. Entra en tu cuenta, cierra este panel y vuelve a pulsar el marcador.");
      return;
    }

    let seguidores, seguidos;
    try {
      seguidores = await obtenerLista("followers", (n) => estado(`Leyendo tus seguidores… ${n}`));
      progreso(50);
      seguidos = await obtenerLista("following", (n) => estado(`Leyendo a quién sigues… ${n}`));
      progreso(100);
    } catch (e) {
      modo = "error";
      estado(`El escaneo falló (${e.message}). No se ha dejado de seguir a nadie.`);
      return;
    }

    const idsSeguidores = new Set(seguidores.map((u) => String(u.pk_id ?? u.pk)));
    lista = seguidos
      .filter((u) => !idsSeguidores.has(String(u.pk_id ?? u.pk)))
      .map((u) => ({
        id: String(u.pk_id ?? u.pk),
        usuario: String(u.username).toLowerCase(),
        nombre: u.full_name || "",
        verificado: !!u.is_verified,
        privado: !!u.is_private,
      }))
      .sort((a, b) => a.usuario.localeCompare(b.usuario));

    modo = "listo";
    estado(`${seguidores.length} seguidores · ${seguidos.length} seguidos · ${lista.length} no te siguen`);
    render();

    // ---------- Dejar de seguir ----------
    ui.go.onclick = async () => {
      if (modo === "dejando") {
        detener = true;
        estado("Deteniendo…");
        actualizar();
        return;
      }
      const objetivo = lista.filter((u) => sel.has(u.id) && !wl.has(u.usuario));
      if (objetivo.length === 0) return;
      const minutos = Math.ceil((objetivo.length * CONFIG.pausaEntreUnfollows + Math.floor((objetivo.length - 1) / 5) * CONFIG.pausaCada5Unfollows) / 60000);
      if (!confirm(`¿Dejar de seguir a ${objetivo.length} cuentas?\nIrá despacio para evitar bloqueos (unos ${minutos} min). Deja esta pestaña abierta.`)) return;

      modo = "dejando";
      detener = false;
      render();
      let hechos = 0, fallos = 0, bloqueado = false;

      for (let i = 0; i < objetivo.length && !detener; i++) {
        const u = objetivo[i];
        estado(`Dejando de seguir a ${u.usuario} (${i + 1}/${objetivo.length})…`);
        const r = await unfollow(u.id).catch(() => "fallo");
        if (r === "bloqueado") { bloqueado = true; break; }
        if (r === "ok") {
          hechos++;
          lista = lista.filter((x) => x.id !== u.id);
          sel.delete(u.id);
          render();
        } else fallos++;
        progreso(Math.round(((i + 1) / objetivo.length) * 100));
        if (i === objetivo.length - 1) break;
        await esperar(conVariacion(CONFIG.pausaEntreUnfollows));
        if ((i + 1) % 5 === 0) await esperar(CONFIG.pausaCada5Unfollows, "Pausa anti-bloqueo…");
      }

      const fueDetenido = detener && !bloqueado;
      modo = "listo";
      detener = false;
      render();
      if (bloqueado) estado(`Instagram bloqueó la acción tras ${hechos} cuentas. Se detuvo para proteger tu cuenta; espera unas horas.`);
      else estado(`Listo: dejaste de seguir a ${hechos} cuentas${fallos ? `, ${fallos} fallaron` : ""}${fueDetenido ? " (detenido)" : ""}.`);
    };
  }
})();

// Botón flotante que abre el panel (definido en panel.js)
(() => {
  if (document.getElementById("iu-boton")) return;
  const b = document.createElement("button");
  b.id = "iu-boton";
  b.textContent = "Unfollowers";
  Object.assign(b.style, {
    position: "fixed", right: "16px", bottom: "16px", zIndex: "2147483646",
    padding: "10px 16px", borderRadius: "999px", border: "none",
    background: "#2f6fde", color: "#fff", font: "600 13px system-ui, sans-serif",
    cursor: "pointer", boxShadow: "0 6px 20px rgba(0,0,0,.3)",
  });
  b.onclick = () => window.__iuAbrir();
  document.body.appendChild(b);
})();

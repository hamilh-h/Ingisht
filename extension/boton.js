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

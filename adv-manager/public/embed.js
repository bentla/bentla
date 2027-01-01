/* ADV Manager : intégration d'un formulaire.
   <script src="https://VOTRE-APP/embed.js" data-form="CLE" async></script> */
(function () {
  var script = document.currentScript;
  if (!script) return;
  var key = script.getAttribute("data-form");
  if (!key || !/^[a-z0-9-]+$/i.test(key)) { console.error("ADV Manager : attribut data-form manquant."); return; }
  var origin = new URL(script.src).origin;
  var frame = document.createElement("iframe");
  frame.src = origin + "/f/" + key + "?embed=1";
  frame.title = script.getAttribute("data-title") || "Demande de devis";
  frame.loading = "lazy";
  frame.style.cssText = "width:100%;border:0;display:block;min-height:480px";
  var target = document.getElementById(script.getAttribute("data-target") || "");
  if (target) target.appendChild(frame); else script.parentNode.insertBefore(frame, script.nextSibling);
  window.addEventListener("message", function (e) {
    if (e.origin !== origin || e.source !== frame.contentWindow || !e.data || e.data.type !== "adv-form-height") return;
    var h = Number(e.data.height);
    if (h > 0 && h < 10000) frame.style.height = h + "px";
  });
})();

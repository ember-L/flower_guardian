
window.addEventListener("load", function () {
  setTimeout(function () {
    var q = function (s) { var e = document.querySelector(s); if (!e) return null; var r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
    var out = {
      card: q(".pot-card"), stage: q(".stage"), art: q(".art"), artSvg: q(".art svg"),
      pager: q(".pager"), sec: q(".sec"), todo: q(".todo"), meta: q(".pot-meta"),
      name: q(".pot-name"), sensors: q(".sensors"), count: document.getElementById("pager-count").textContent
    };
    var pre = document.createElement("pre"); pre.id = "probe"; pre.textContent = "@@" + JSON.stringify(out) + "@@";
    document.body.appendChild(pre);
  }, 700);
});
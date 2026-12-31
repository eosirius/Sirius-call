// Tela local "conectar" do app Tauri: pede o endereço do servidor e deixa o app testá-lo e abri-lo.
// Só ela chama `get_connect_info` e `connect_server` (veja capabilities/local.json).
(function () {
  var form = document.getElementById("form");
  var input = document.getElementById("url");
  var submit = document.getElementById("submit");
  var errorBox = document.getElementById("error");

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  }

  var tauri = window.__TAURI__;
  if (!tauri || !tauri.core) {
    showError("Esta tela só funciona dentro do app Sirius-call.");
    submit.disabled = true;
    return;
  }

  tauri.core.invoke("get_connect_info").then(function (info) {
    if (info && info.current && !input.value) input.value = info.current;
  });
  input.focus();

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    showError("");
    submit.disabled = true;
    submit.textContent = "Conectando…";
    tauri.core
      .invoke("connect_server", { url: input.value })
      .then(function (result) {
        // Em caso de sucesso o app já está abrindo o servidor nesta janela.
        if (!result.ok) showError(result.error);
      })
      .catch(function () {
        showError("Algo deu errado. Tente de novo.");
      })
      .finally(function () {
        submit.disabled = false;
        submit.textContent = "Conectar";
      });
  });
})();

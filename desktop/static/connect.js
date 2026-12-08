// Tela local "conectar": pede o endereço do servidor ao usuário e deixa o app testá-lo e abri-lo.
(function () {
  var form = document.getElementById("form");
  var input = document.getElementById("url");
  var submit = document.getElementById("submit");
  var errorBox = document.getElementById("error");

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  }

  var params = new URLSearchParams(window.location.search);
  showError(params.get("error") || "");

  var bridge = window.siriusConnect;
  if (!bridge) {
    showError("Esta tela só funciona dentro do app Sirius-call.");
    submit.disabled = true;
    return;
  }

  bridge.getInfo().then(function (info) {
    if (info && info.current && !input.value) input.value = info.current;
  });
  input.focus();

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    showError("");
    submit.disabled = true;
    submit.textContent = "Conectando…";
    bridge
      .connect(input.value)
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

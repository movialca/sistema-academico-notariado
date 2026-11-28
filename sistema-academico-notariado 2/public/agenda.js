'use strict';
document.querySelectorAll('[data-copiar]').forEach(boton => {
  boton.addEventListener('click', async () => {
    const texto = boton.parentElement.querySelector('textarea');
    const estado = boton.parentElement.querySelector('[role="status"]');
    try {
      await navigator.clipboard.writeText(texto.value);
      estado.textContent = 'Copiado.';
    } catch {
      texto.select();
      estado.textContent = 'Copiá el texto seleccionado.';
    }
  });
});

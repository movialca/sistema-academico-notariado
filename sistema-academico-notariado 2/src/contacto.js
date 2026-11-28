'use strict';

function numeroWhatsApp(valor) {
  if (typeof valor !== 'string' || valor.length > 40 || !/^\+?[0-9() .-]+$/.test(valor.trim())) return null;
  const texto = valor.trim();
  let numero = texto.replace(/\D/g, '');
  if (texto.startsWith('00')) numero = numero.slice(2);
  else if (!texto.startsWith('+') && /^09\d{8}$/.test(numero)) numero = '595' + numero.slice(1);
  else if (!texto.startsWith('+') && /^9\d{8}$/.test(numero)) numero = '595' + numero;
  return /^[1-9]\d{7,14}$/.test(numero) ? numero : null;
}

function correoValido(valor) {
  return typeof valor === 'string' && valor.length <= 254 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(valor);
}

function enlaceWhatsApp(valor) {
  const numero = numeroWhatsApp(valor);
  return numero ? 'https://wa.me/' + numero : null;
}

module.exports = { numeroWhatsApp, correoValido, enlaceWhatsApp };

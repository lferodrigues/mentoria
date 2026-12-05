// Área do aluno: o acesso agora é protegido pelo login do Firebase (ver aulas.js).
// O antigo bloqueio por "página de origem" foi removido porque expulsava o aluno ao recarregar a página.

// Atualiza o ano no rodapé
var campoAno = document.getElementById('currentYear');
if (campoAno) { campoAno.textContent = new Date().getFullYear(); }

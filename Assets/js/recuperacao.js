/*
 * recuperacao.js - recuperação de senha com o Firebase Authentication.
 *  1) /recuperacao              -> o aluno informa o e-mail e o Firebase envia o link
 *                                  (sendPasswordResetEmail);
 *  2) /recuperacao?mode=resetPassword&oobCode=...
 *                               -> página aberta pelo link do e-mail: confere o código
 *                                  (verifyPasswordResetCode) e grava a senha nova
 *                                  (confirmPasswordReset).
 * Para o link do e-mail abrir esta página (em vez da página padrão do Firebase), em
 * Firebase > Authentication > Templates > Redefinição de senha, use "Personalizar URL de ação"
 * com https://professorfeliperodrigues.com.br/recuperacao
 */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var auth = firebase.auth();
    auth.languageCode = 'pt-BR';
    var params = new URLSearchParams(window.location.search);
    var modo = params.get('mode');
    var codigo = params.get('oobCode');
    var ultimoEmail = '';

    $('ano').textContent = new Date().getFullYear();

    function carregando(botao, sim) {
        botao.disabled = sim;
        botao.classList.toggle('carregando', sim);
    }

    function mostrar(id) {
        ['form-pedido', 'tela-enviado', 'form-nova', 'tela-final'].forEach(function (t) { $(t).hidden = t !== id; });
    }

    function final(ok, titulo, texto) {
        mostrar('tela-final');
        $('final-icone').textContent = ok ? '✓' : '!';
        $('final-icone').className = 'icone-topo ' + (ok ? 'icone-topo--ok' : 'icone-topo--erro');
        $('final-titulo').textContent = titulo;
        $('final-texto').textContent = texto;
        if (!ok) {
            $('final-botao').href = './recuperacao';
            $('final-botao').querySelector('.texto').textContent = 'Pedir um novo link';
        }
    }

    // ---------- Passo 1: enviar o link ----------
    function enviar(email) {
        var voltar = { url: window.location.origin + '/login', handleCodeInApp: false };
        return auth.sendPasswordResetEmail(email, voltar).catch(function (erro) {
            // Domínio ainda não autorizado para o "voltar ao site": envia sem ele
            if (erro && /continue-uri|unauthorized-domain|invalid-continue/.test(erro.code || '')) {
                return auth.sendPasswordResetEmail(email);
            }
            throw erro;
        });
    }

    $('form-pedido').addEventListener('submit', function (e) {
        e.preventDefault();
        var erro = $('erro-pedido');
        var botao = $('botao-pedido');
        erro.textContent = '';
        var email = $('email').value.trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { erro.textContent = 'Digite um e-mail válido.'; return; }
        carregando(botao, true);
        window.Verificacao.verificar()
            .then(function () { return enviar(email); })
            .then(function () {
                ultimoEmail = email;
                $('email-enviado').textContent = email;
                mostrar('tela-enviado');
            })
            .catch(function (falha) {
                var c = falha && falha.code;
                if (c === 'auth/user-not-found') {
                    // Não revela se o e-mail existe: mostra a mesma tela
                    ultimoEmail = email;
                    $('email-enviado').textContent = email;
                    mostrar('tela-enviado');
                    return;
                }
                erro.textContent = c === 'auth/too-many-requests' ? 'Muitas tentativas. Aguarde alguns minutos.'
                    : c === 'auth/network-request-failed' ? 'Sem conexão. Verifique sua internet.'
                    : c === 'auth/invalid-email' ? 'E-mail inválido.'
                    : (falha && !c && falha.message) || 'Não foi possível enviar agora. Tente de novo.';
            })
            .then(function () { carregando(botao, false); });
    });

    $('reenviar').addEventListener('click', function () {
        var b = this;
        b.disabled = true;
        enviar(ultimoEmail).catch(function () {}).then(function () {
            b.textContent = 'Enviado de novo ✓';
            setTimeout(function () { b.disabled = false; b.textContent = 'Enviar de novo'; }, 30000);
        });
    });

    // ---------- Passo 2: criar a senha nova ----------
    function forca(s) {
        var p = 0;
        if (s.length >= 6) { p++; }
        if (s.length >= 10) { p++; }
        if (/[A-Z]/.test(s) && /[a-z]/.test(s)) { p++; }
        if (/\d/.test(s)) { p++; }
        if (/[^A-Za-z0-9]/.test(s)) { p++; }
        return p;
    }
    $('nova').addEventListener('input', function () {
        var p = this.value ? forca(this.value) : 0;
        var nomes = ['', 'Fraca', 'Razoável', 'Boa', 'Forte', 'Muito forte'];
        var cores = ['', '#ff5d6c', '#ffb84d', '#ffd166', '#3ddc97', '#2cc8ff'];
        $('forca-barra').style.width = (p * 20) + '%';
        $('forca-barra').style.background = cores[p];
        $('forca-texto').textContent = p ? 'Força da senha: ' + nomes[p] : '';
    });
    $('mostrar-nova').addEventListener('click', function () {
        var ver = $('nova').type === 'password';
        $('nova').type = $('nova2').type = ver ? 'text' : 'password';
        this.textContent = ver ? 'Ocultar' : 'Mostrar';
    });

    var emailConta = '';
    $('form-nova').addEventListener('submit', function (e) {
        e.preventDefault();
        var erro = $('erro-nova');
        var botao = $('botao-nova');
        erro.textContent = '';
        var s = $('nova').value;
        if (s.length < 6) { erro.textContent = 'A senha precisa de pelo menos 6 caracteres.'; return; }
        if (s !== $('nova2').value) { erro.textContent = 'As senhas não são iguais.'; return; }
        carregando(botao, true);
        auth.confirmPasswordReset(codigo, s)
            .then(function () {
                final(true, 'Senha alterada!', 'Pronto! Agora entre com ' + emailConta + ' e a sua senha nova.');
            })
            .catch(function (falha) {
                carregando(botao, false);
                var c = falha && falha.code;
                if (c === 'auth/expired-action-code' || c === 'auth/invalid-action-code') {
                    final(false, 'Link vencido', 'Este link já foi usado ou venceu. Peça um novo link de recuperação.');
                } else {
                    erro.textContent = c === 'auth/weak-password' ? 'Senha fraca. Use pelo menos 6 caracteres.'
                        : 'Não foi possível salvar a senha. Tente de novo.';
                }
            });
    });

    // ---------- Qual tela mostrar ----------
    if (modo === 'resetPassword' && codigo) {
        mostrar('');
        auth.verifyPasswordResetCode(codigo).then(function (email) {
            emailConta = email;
            $('email-conta').textContent = email;
            mostrar('form-nova');
            $('nova').focus();
        }).catch(function () {
            final(false, 'Link inválido ou vencido', 'Este link de recuperação já foi usado ou venceu. Peça um novo link.');
        });
    } else if ((modo === 'verifyEmail' || modo === 'recoverEmail') && codigo) {
        mostrar('');
        auth.applyActionCode(codigo).then(function () {
            final(true, modo === 'verifyEmail' ? 'E-mail confirmado!' : 'E-mail restaurado!',
                modo === 'verifyEmail' ? 'Seu e-mail foi confirmado. Já pode entrar na plataforma.'
                    : 'O e-mail da sua conta voltou ao anterior. Por segurança, troque sua senha.');
        }).catch(function () {
            final(false, 'Link inválido ou vencido', 'Este link já foi usado ou venceu.');
        });
    } else {
        var sugerido = params.get('email');
        if (sugerido) { $('email').value = sugerido; }
        window.Verificacao.iniciar('#turnstile');
    }
})();
